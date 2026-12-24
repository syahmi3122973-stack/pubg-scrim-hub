"""
Harvests 100% human-verified REAL GameLoop digit crops (0-9 + 10_noise slashes)
from raw 1280x760 Spectator & 1920x1080 Result screenshots into ml-trainer/raw_dataset_real/.

Also renders a visual contact sheet at ml-trainer/output/real_crops_montage.png
so every extracted crop can be visually verified before retraining ONNX v2.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Dict, List, Tuple

import cv2
import numpy as np

from augment import CLASS_FOLDERS, preprocess_crop_to_tensor_16x24

UPLOADED_DIR = Path(
    r"C:\Users\rykho\.gemini\antigravity\brain\42a4b6b3-e943-4300-89df-19e821a5a5ea\.user_uploaded"
)
OUT_DIR = Path(__file__).resolve().parent / "raw_dataset_real"
MONTAGE_PATH = Path(__file__).resolve().parent / "output" / "real_crops_montage.png"

# Pixel-verified coordinates inside a raw 1280x760 GameLoop 3x3 Spectator viewport:
COL_KILL_X = [(0.214, 0.258), (0.521, 0.565), (0.828, 0.872)]
COL_SLOT_X = [(0.018, 0.068), (0.325, 0.375), (0.632, 0.682)]
ROW_Y_CENTERS = [
    [176 / 760, 219 / 760, 262 / 760, 305 / 760],
    [382 / 760, 425 / 760, 468 / 760, 511 / 760],
    [591 / 760, 634 / 760, 677 / 760, 720 / 760],
]

RAW_1280_SPECS = [
    {
        "file": "media_1798049744821_af2b9f99.jpg",
        "dy": 0,
        "cards": [
            # (col_idx, row_idx, slot_num, [r0, r1, r2, r3])
            (0, 0, 6, [0, 0, 0, 1]),
            (1, 0, 7, [0, 0, 1, 1]),
            (2, 0, 8, [0, 0, 0, 0]),
            (0, 1, 9, [1, 1, 1, 1]),
            (1, 1, 10, [8, 4, 5, 2]),
            (2, 1, 11, [3, 2, 2, 2]),
            (0, 2, 12, [4, 0, 1, 0]),
            (1, 2, 13, [5, 2, 1, 4]),
            (2, 2, 14, [3, 1, 1, 0]),
        ],
    },
    {
        "file": "media_1798049744828_c27ee8fb.jpg",
        "dy": 13,
        "cards": [
            (0, 0, 9, [1, 1, 1, 1]),
            (1, 0, 10, [8, 4, 5, 2]),
            (2, 0, 11, [3, 2, 2, 2]),
            (0, 1, 12, [4, 0, 1, 0]),
            (1, 1, 13, [5, 2, 1, 4]),
            (2, 1, 14, [3, 1, 1, 0]),
            (0, 2, 15, [5, 2, 1, 0]),
            (1, 2, 16, [1, 1, 1, 0]),
            (2, 2, 17, [3, 2, 3, 5]),
        ],
    },
]


def extract_kill_digit_and_slash(strip_bgr: np.ndarray) -> Tuple[np.ndarray | None, np.ndarray | None]:
    """Slices strictly between '/' anchor and 'E' anchor inside a '/X Eliminations' strip."""
    if strip_bgr is None or strip_bgr.size == 0:
        return None, None
    h, w = strip_bgr.shape[:2]
    if h < 10 or w < 30:
        return None, None

    plane = strip_bgr.max(axis=2).astype(np.float32)
    margin = np.concatenate([plane[:2, :].ravel(), plane[-2:, :].ravel()])
    bg_luma = float(np.median(margin))
    peak = float(np.percentile(plane, 99))
    if peak - bg_luma < 22.0:
        return None, None

    thr = bg_luma + (peak - bg_luma) * 0.42
    mask = (plane > thr).astype(np.uint8)
    col_ink = mask.sum(axis=0)

    runs: List[Tuple[int, int]] = []
    in_run = False
    rs = 0
    for x in range(w):
        if col_ink[x] >= 2:
            if not in_run:
                in_run = True
                rs = x
        elif in_run:
            if x - rs >= 2:
                runs.append((rs, x - 1))
            in_run = False
    if in_run and w - rs >= 2:
        runs.append((rs, w - 1))

    if len(runs) < 2:
        return None, None

    slash_idx = -1
    for i, (xa, xb) in enumerate(runs):
        if xa < w * 0.55 and 2 <= (xb - xa + 1) <= int(h * 0.55):
            slash_idx = i
            break
    if slash_idx < 0 or slash_idx + 1 >= len(runs):
        return None, None

    sx0, sx1 = runs[slash_idx]
    slash_crop = strip_bgr[max(0, 1) : min(h, h - 1), max(0, sx0 - 1) : min(w, sx1 + 2)]

    dx0, dx1 = runs[slash_idx + 1]
    dw = dx1 - dx0 + 1
    if dx0 - sx1 > int(h * 0.55) or dw < 2 or dw > int(h * 0.65):
        return None, slash_crop

    sub_mask = mask[:, dx0 : dx1 + 1]
    ys = np.where(sub_mask.sum(axis=1) >= 1)[0]
    if ys.size == 0:
        return None, slash_crop
    y0 = max(0, int(ys.min()) - 1)
    y1 = min(h, int(ys.max()) + 2)
    digit_crop = strip_bgr[y0:y1, max(0, dx0 - 1) : min(w, dx1 + 2)]
    if digit_crop.shape[0] < 8 or digit_crop.shape[1] < 3:
        return None, slash_crop
    return digit_crop, slash_crop


def extract_slot_right_digit(box_bgr: np.ndarray) -> np.ndarray | None:
    """Extracts the 2nd (ones-place) digit of a 2-digit color-coded PUBG slot badge (e.g., 06->6, 07->7, 09->9)."""
    if box_bgr is None or box_bgr.size == 0:
        return None
    plane = box_bgr.max(axis=2).astype(np.float32)
    bg = float(np.percentile(plane, 30))
    peak = float(np.percentile(plane, 99))
    if peak - bg < 18.0:
        return None
    mask = (plane > bg + (peak - bg) * 0.45).astype(np.uint8)
    col = mask.sum(axis=0)
    runs: List[Tuple[int, int]] = []
    in_r = False
    rs = 0
    for x in range(box_bgr.shape[1]):
        if col[x] >= 3:
            if not in_r:
                in_r = True
                rs = x
        elif in_r:
            if x - rs >= 3:
                runs.append((rs, x - 1))
            in_r = False
    if in_r and box_bgr.shape[1] - rs >= 3:
        runs.append((rs, box_bgr.shape[1] - 1))
    if len(runs) != 2:
        return None
    dx0, dx1 = runs[1]
    ys = np.where(mask[:, dx0 : dx1 + 1].sum(axis=1) >= 1)[0]
    if ys.size < 14:
        return None
    y0 = max(0, int(ys.min()) - 1)
    y1 = min(box_bgr.shape[0], int(ys.max()) + 2)
    crop = box_bgr[y0:y1, max(0, dx0 - 1) : min(box_bgr.shape[1], dx1 + 2)]
    if crop.shape[0] < 16 or crop.shape[1] < 6:
        return None
    m = crop.max(axis=2)
    return cv2.cvtColor(m, cv2.COLOR_GRAY2BGR)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for cls_name in CLASS_FOLDERS:
        d = OUT_DIR / cls_name
        d.mkdir(parents=True, exist_ok=True)
        for old in d.glob("*.png"):
            old.unlink()

    saved: Dict[int, List[Path]] = {i: [] for i in range(11)}
    counter = 0

    for spec in RAW_1280_SPECS:
        fpath = UPLOADED_DIR / spec["file"]
        img = cv2.imread(str(fpath))
        if img is None:
            continue
        vh, vw = img.shape[:2]
        dy = int(spec.get("dy", 0))
        print(f"[SCAN] {fpath.name} ({vw}x{vh}, dy={dy})")

        for ci, ri, slot_num, row_digits in spec["cards"]:
            # 1. Harvest kill digits + '/' slash noise
            kx0 = int(round(vw * COL_KILL_X[ci][0]))
            kx1 = int(round(vw * COL_KILL_X[ci][1]))
            half_h = max(16, int(round(vh * 0.025)))
            for r_idx, true_digit in enumerate(row_digits):
                cy = int(round(vh * ROW_Y_CENTERS[ri][r_idx])) + dy
                y0, y1 = max(0, cy - half_h), min(vh, cy + half_h)
                strip = img[y0:y1, max(0, kx0) : min(vw, kx1)]
                digit_crop, slash_crop = extract_kill_digit_and_slash(strip)
                if true_digit is not None and digit_crop is not None:
                    counter += 1
                    p = OUT_DIR / str(true_digit) / f"kill_{fpath.stem}_c{ci}r{ri}_p{r_idx}_{counter}.png"
                    cv2.imwrite(str(p), digit_crop)
                    saved[true_digit].append(p)
                if slash_crop is not None and len(saved[10]) < 40:
                    counter += 1
                    sp = OUT_DIR / "10_noise" / f"slash_{fpath.stem}_{counter}.png"
                    cv2.imwrite(str(sp), slash_crop)
                    saved[10].append(sp)

            # 2. Harvest scarce REAL GameLoop digits (6, 7, 8, 9) from the 2-digit color-coded slot badges
            ones = slot_num % 10
            if ones in (6, 7, 8, 9):
                sx0 = int(round(vw * COL_SLOT_X[ci][0]))
                sx1 = int(round(vw * COL_SLOT_X[ci][1]))
                cy = int(round(vh * ROW_Y_CENTERS[ri][0])) + dy
                slot_box = img[max(0, cy - 22) : min(vh, cy + 22), max(0, sx0) : min(vw, sx1)]
                scrop = extract_slot_right_digit(slot_box)
                if scrop is not None:
                    counter += 1
                    p = OUT_DIR / str(ones) / f"slot_{slot_num}_{fpath.stem}_{counter}.png"
                    cv2.imwrite(str(p), scrop)
                    saved[ones].append(p)

    # Dark blank background patches as 10_noise
    sample_raw = cv2.imread(str(UPLOADED_DIR / "media_1798049744821_af2b9f99.jpg"))
    if sample_raw is not None:
        h, w = sample_raw.shape[:2]
        for k, (fx, fy) in enumerate([(0.16, 0.23), (0.48, 0.50), (0.80, 0.77), (0.16, 0.50), (0.48, 0.77)]):
            patch = sample_raw[int(h * fy) : int(h * fy) + 24, int(w * fx) : int(w * fx) + 16]
            if patch.shape[:2] == (24, 16):
                p = OUT_DIR / "10_noise" / f"bg_{k}.png"
                cv2.imwrite(str(p), patch)
                saved[10].append(p)

    print("\n--- Harvested Real GameLoop Crops Summary ---")
    for cls_idx, name in enumerate(CLASS_FOLDERS):
        print(f"  Class {name:>8s}: {len(saved[cls_idx]):>3d} real crops")

    # Visual montage (up to 12 normalized 16x24 tensors per class)
    cell_w, cell_h, pad = 48, 72, 6
    max_cols = 12
    montage_w = 110 + max_cols * (cell_w + pad) + pad
    montage_h = len(CLASS_FOLDERS) * (cell_h + pad) + pad
    montage = np.full((montage_h, montage_w, 3), 18, dtype=np.uint8)
    for cls_idx, name in enumerate(CLASS_FOLDERS):
        ry = pad + cls_idx * (cell_h + pad)
        cv2.putText(
            montage,
            f"{name} ({len(saved[cls_idx])})",
            (8, ry + 42),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            (0, 255, 215),
            1,
            cv2.LINE_AA,
        )
        for j, p in enumerate(saved[cls_idx][:max_cols]):
            bgr = cv2.imread(str(p))
            if bgr is None:
                continue
            tens = preprocess_crop_to_tensor_16x24(bgr, "KILL_HEADER", is_bgr=True)[0]
            vis = np.clip(tens * 255.0, 0, 255).astype(np.uint8)
            vis = cv2.resize(vis, (cell_w, cell_h), interpolation=cv2.INTER_NEAREST)
            vis_bgr = cv2.cvtColor(vis, cv2.COLOR_GRAY2BGR)
            rx = 110 + pad + j * (cell_w + pad)
            montage[ry : ry + cell_h, rx : rx + cell_w] = vis_bgr

    MONTAGE_PATH.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(MONTAGE_PATH), montage)
    (OUT_DIR / "metadata.json").write_text(
        json.dumps({name: len(saved[i]) for i, name in enumerate(CLASS_FOLDERS)}, indent=2),
        encoding="utf-8",
    )
    print(f"\n[OK] Montage saved: {MONTAGE_PATH}")


if __name__ == "__main__":
    main()
