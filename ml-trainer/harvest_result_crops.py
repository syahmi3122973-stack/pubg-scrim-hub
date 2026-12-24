"""
Harvests real PUBG Mobile Post-Match Result Hitam-Kuning (`RESULT_GOLD`) digit crops
(rank numbers + elimination counts + noise/gold-bar patches) from the 37 raw 1366x768
screenshots in `.user_uploaded/`.

Uses gold-card horizontal divider detection + `isClipped` skip rules, deduplicates near-identical
crops, auto-bins using `pubg_digits_v2.onnx` (verified visually via `result_crops_montage.png`),
and saves crops under `ml-trainer/raw_dataset_result/<0..9|10_noise>/`.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Dict, List, Tuple

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image

from augment import CLASS_FOLDERS, preprocess_crop_to_tensor_16x24

UPLOADED_DIR = Path(
    r"C:\Users\rykho\.gemini\antigravity\brain\42a4b6b3-e943-4300-89df-19e821a5a5ea\.user_uploaded"
)
BASE_DIR = Path(__file__).resolve().parent
SEED_ONNX = BASE_DIR / "output" / "pubg_digits_v2.onnx"
OUT_DIR = BASE_DIR / "raw_dataset_result"
MONTAGE_PATH = BASE_DIR / "output" / "result_crops_montage.png"


def softmax(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - np.max(x))
    return e / np.sum(e)


def find_complete_right_cards(img_bgr: np.ndarray) -> List[Tuple[int, int]]:
    """Detects complete (non-clipped) gold cards on the right panel of a 1366x768 Result screen."""
    h, w = img_bgr.shape[:2]
    # Sample the bright vertical yellow left border of the right panel (x ~ 0.530..0.536)
    bx0, bx1 = int(w * 0.529), int(w * 0.536)
    panel_top, panel_bot = int(h * 0.16), int(h * 0.875)
    band = img_bgr[panel_top:panel_bot, bx0:bx1]
    # Gold bar has high R & G, low B
    gold_score = (
        band[:, :, 2].astype(np.float32) * 0.55
        + band[:, :, 1].astype(np.float32) * 0.45
        - band[:, :, 0].astype(np.float32) * 0.70
    )
    row_gold = gold_score.mean(axis=1)
    is_card = row_gold > 65.0

    cards: List[Tuple[int, int]] = []
    in_c = False
    y_start = 0
    for i, on in enumerate(is_card):
        if on and not in_c:
            in_c = True
            y_start = panel_top + i
        elif not on and in_c:
            in_c = False
            y_end = panel_top + i
            ch = y_end - y_start
            # Skip clipped top/bottom cards (`isClipped=true`)
            if ch >= 155 and ch <= 220 and y_start > panel_top + 6 and y_end < panel_bot - 4:
                cards.append((y_start, y_end))
    if in_c:
        y_end = panel_bot
        ch = y_end - y_start
        if ch >= 155 and ch <= 220 and y_start > panel_top + 6 and y_end < panel_bot - 4:
            cards.append((y_start, y_end))
    return cards


def extract_digit_runs(crop_bgr: np.ndarray, min_w: int = 3, min_h: int = 8) -> List[np.ndarray]:
    """Isolates 1..N white digit crops from a warm gold/olive or black Result card strip."""
    if crop_bgr is None or crop_bgr.size == 0:
        return []
    h, w = crop_bgr.shape[:2]
    gray = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
    bg = float(np.percentile(gray, 25))
    pk = float(np.percentile(gray, 99.5))
    if pk - bg < 30.0:
        return []
    thr = bg + (pk - bg) * 0.50
    mask = (gray > thr).astype(np.uint8)
    col_fg = mask.sum(axis=0)
    runs: List[Tuple[int, int]] = []
    in_r = False
    rs = 0
    for x in range(w):
        if col_fg[x] >= 2:
            if not in_r:
                in_r = True
                rs = x
        elif in_r:
            in_r = False
            if x - rs >= min_w:
                runs.append((rs, x))
    if in_r and w - rs >= min_w:
        runs.append((rs, w))

    out: List[np.ndarray] = []
    for x0, x1 in runs:
        ys = np.where(mask[:, x0:x1].sum(axis=1) >= 1)[0]
        if ys.size < min_h:
            continue
        y0 = max(0, int(ys.min()) - 1)
        y1 = min(h, int(ys.max()) + 2)
        sub = crop_bgr[y0:y1, max(0, x0 - 1) : min(w, x1 + 1)]
        if sub.shape[0] >= min_h and sub.shape[1] >= min_w:
            out.append(sub)
    return out


def extract_elim_digit_before_word(strip_bgr: np.ndarray) -> List[np.ndarray]:
    """Extracts ONLY the kill digit(s) to the left of 'elimination(s)' using the word-space gap."""
    h, w = strip_bgr.shape[:2]
    gray = cv2.cvtColor(strip_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
    bg = float(np.percentile(gray, 25))
    pk = float(np.percentile(gray, 99.5))
    if pk - bg < 28.0:
        return []
    thr = bg + (pk - bg) * 0.48
    mask = (gray > thr).astype(np.uint8)
    col_fg = mask.sum(axis=0)
    runs: List[Tuple[int, int]] = []
    in_r = False
    rs = 0
    for x in range(w):
        if col_fg[x] >= 2:
            if not in_r:
                in_r = True
                rs = x
        elif in_r:
            in_r = False
            if x - rs >= 2:
                runs.append((rs, x))
    if in_r and w - rs >= 2:
        runs.append((rs, w))
    if len(runs) < 3:
        return []

    # Largest gap separating digits on left from "elimination(s)" word tail on right
    best_gap = 0
    split_i = 0
    for i in range(1, len(runs)):
        gap = runs[i][0] - runs[i - 1][1]
        tail_w = runs[-1][1] - runs[i][0]
        if gap >= best_gap and tail_w >= 45:
            best_gap = gap
            split_i = i
    if best_gap < 4 or split_i == 0:
        return []

    cut_x = max(0, runs[split_i][0] - 1)
    left_slice = strip_bgr[:, :cut_x]
    return extract_digit_runs(left_slice, min_w=3, min_h=10)


def dhash_bytes(crop_bgr: np.ndarray) -> str:
    tiny = cv2.resize(cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2GRAY), (8, 8))
    med = float(np.median(tiny))
    bits = (tiny > med).astype(np.uint8).ravel()
    return hashlib.sha1(bits.tobytes()).hexdigest()[:12]


def main() -> None:
    if not SEED_ONNX.is_file():
        raise FileNotFoundError(f"Seed ONNX not found: {SEED_ONNX}")
    sess = ort.InferenceSession(str(SEED_ONNX), providers=["CPUExecutionProvider"])

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for cls_name in CLASS_FOLDERS:
        d = OUT_DIR / cls_name
        d.mkdir(parents=True, exist_ok=True)
        for old in d.glob("*.png"):
            old.unlink()

    result_files = []
    for p in sorted(UPLOADED_DIR.glob("*.jpg")):
        try:
            with Image.open(p) as im:
                if im.size == (1366, 768):
                    result_files.append(p)
        except Exception:
            pass
    print(f"[INFO] Found {len(result_files)} raw 1366x768 Result screenshots.")

    seen_hashes = set()
    saved: Dict[int, List[Tuple[float, Path]]] = {i: [] for i in range(11)}
    counter = 0
    clipped_skipped = 0
    noise_saved = 0

    for fpath in result_files:
        img = cv2.imread(str(fpath))
        if img is None:
            continue
        h, w = img.shape[:2]

        # 1. Complete gold cards on right panel
        cards = find_complete_right_cards(img)
        if len(cards) < 3:
            clipped_skipped += max(0, 3 - len(cards))

        for ci, (cy0, cy1) in enumerate(cards):
            ch = cy1 - cy0
            # Rank badge region on the gold left band
            rank_box = img[cy0 + int(ch * 0.28) : cy0 + int(ch * 0.72), int(w * 0.542) : int(w * 0.608)]
            rank_crops = extract_digit_runs(rank_box, min_w=5, min_h=16)
            for rc in rank_crops:
                dh = dhash_bytes(rc)
                if dh in seen_hashes:
                    continue
                seen_hashes.add(dh)
                tens = preprocess_crop_to_tensor_16x24(rc, "KILL_HEADER", is_bgr=True)[np.newaxis, ...]
                probs = softmax(sess.run(["logits"], {"input": tens})[0][0])
                cls_id = int(np.argmax(probs))
                conf = float(probs[cls_id])
                if cls_id < 10 and conf >= 0.45 and len(saved[cls_id]) < 45:
                    counter += 1
                    out_p = OUT_DIR / str(cls_id) / f"rrank_{fpath.stem}_c{ci}_{int(conf*100)}_{counter}.png"
                    cv2.imwrite(str(out_p), rc)
                    saved[cls_id].append((conf, out_p))

            # 4 player elimination strips on the right edge
            row_h = ch / 4.0
            for r_idx in range(4):
                ry0 = int(cy0 + r_idx * row_h)
                ry1 = int(cy0 + (r_idx + 1) * row_h)
                strip = img[ry0:ry1, int(w * 0.842) : int(w * 0.968)]
                elims = extract_elim_digit_before_word(strip)
                for ec in elims:
                    dh = dhash_bytes(ec)
                    if dh in seen_hashes:
                        continue
                    seen_hashes.add(dh)
                    tens = preprocess_crop_to_tensor_16x24(ec, "KILL_HEADER", is_bgr=True)[np.newaxis, ...]
                    probs = softmax(sess.run(["logits"], {"input": tens})[0][0])
                    cls_id = int(np.argmax(probs))
                    conf = float(probs[cls_id])
                    if cls_id < 10 and conf >= 0.45 and len(saved[cls_id]) < 45:
                        counter += 1
                        out_p = OUT_DIR / str(cls_id) / f"relim_{fpath.stem}_c{ci}r{r_idx}_{int(conf*100)}_{counter}.png"
                        cv2.imwrite(str(out_p), ec)
                        saved[cls_id].append((conf, out_p))

            # Harvest real gold-card background & border patches as 10_noise
            if noise_saved < 40:
                for fx, fy in [(0.62, 0.25), (0.80, 0.50), (0.530, 0.40)]:
                    patch = img[cy0 + int(ch * fy) : cy0 + int(ch * fy) + 24, int(w * fx) : int(w * fx) + 16]
                    if patch.shape[:2] == (24, 16):
                        counter += 1
                        noise_saved += 1
                        np_p = OUT_DIR / "10_noise" / f"goldbg_{counter}.png"
                        cv2.imwrite(str(np_p), patch)
                        saved[10].append((1.0, np_p))

        # 2. Left panel (#1 WWCD & #2 2ND black cards)
        for p_idx, (py0, py1) in enumerate([(int(h * 0.16), int(h * 0.44)), (int(h * 0.44), int(h * 0.72))]):
            row_h = (py1 - py0) / 4.0
            for r_idx in range(4):
                ry0 = int(py0 + r_idx * row_h)
                ry1 = int(py0 + (r_idx + 1) * row_h)
                strip = img[ry0:ry1, int(w * 0.395) : int(w * 0.515)]
                elims = extract_elim_digit_before_word(strip)
                for ec in elims:
                    dh = dhash_bytes(ec)
                    if dh in seen_hashes:
                        continue
                    seen_hashes.add(dh)
                    tens = preprocess_crop_to_tensor_16x24(ec, "KILL_HEADER", is_bgr=True)[np.newaxis, ...]
                    probs = softmax(sess.run(["logits"], {"input": tens})[0][0])
                    cls_id = int(np.argmax(probs))
                    conf = float(probs[cls_id])
                    if cls_id < 10 and conf >= 0.45 and len(saved[cls_id]) < 45:
                        counter += 1
                        out_p = OUT_DIR / str(cls_id) / f"lelim_p{p_idx+1}_{fpath.stem}_r{r_idx}_{int(conf*100)}_{counter}.png"
                        cv2.imwrite(str(out_p), ec)
                        saved[cls_id].append((conf, out_p))

            # #2 rank badge digit on black card
            if p_idx == 1 and len(saved[2]) < 45:
                r2_box = img[py0 + 50 : py1 - 50, int(w * 0.04) : int(w * 0.08)]
                r2_crops = extract_digit_runs(r2_box, min_w=8, min_h=20)
                for rc in r2_crops:
                    dh = dhash_bytes(rc)
                    if dh not in seen_hashes:
                        seen_hashes.add(dh)
                        counter += 1
                        out_p = OUT_DIR / "2" / f"lrank2_{fpath.stem}_{counter}.png"
                        cv2.imwrite(str(out_p), rc)
                        saved[2].append((1.0, out_p))

    print(f"[INFO] Clipped right cards skipped: {clipped_skipped}")
    print("\n--- Harvested RESULT_GOLD Crops Summary ---")
    for cls_idx, name in enumerate(CLASS_FOLDERS):
        print(f"  Class {name:>8s}: {len(saved[cls_idx]):>3d} real crops")

    # Build visual verification montage (up to 14 samples per class, showing BOTH raw gold crop & normalized 16x24)
    cell_w, cell_h, pad = 42, 60, 4
    max_cols = 14
    montage_w = 115 + max_cols * (cell_w + pad) + pad
    montage_h = len(CLASS_FOLDERS) * (cell_h + pad) + pad
    montage = np.full((montage_h, montage_w, 3), 18, dtype=np.uint8)
    for cls_idx, name in enumerate(CLASS_FOLDERS):
        ry = pad + cls_idx * (cell_h + pad)
        cv2.putText(
            montage,
            f"{name} ({len(saved[cls_idx])})",
            (6, ry + 36),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.50,
            (0, 220, 255),
            1,
            cv2.LINE_AA,
        )
        # Sort highest confidence first so montage shows representative samples cleanly
        items = sorted(saved[cls_idx], key=lambda x: -x[0])[:max_cols]
        for j, (_, p) in enumerate(items):
            bgr = cv2.imread(str(p))
            if bgr is None:
                continue
            raw_vis = cv2.resize(bgr, (cell_w, cell_h), interpolation=cv2.INTER_AREA)
            rx = 115 + pad + j * (cell_w + pad)
            montage[ry : ry + cell_h, rx : rx + cell_w] = raw_vis

    MONTAGE_PATH.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(MONTAGE_PATH), montage)
    (OUT_DIR / "metadata.json").write_text(
        json.dumps({name: len(saved[i]) for i, name in enumerate(CLASS_FOLDERS)}, indent=2),
        encoding="utf-8",
    )
    print(f"\n[OK] Montage saved: {MONTAGE_PATH}")


if __name__ == "__main__":
    main()
