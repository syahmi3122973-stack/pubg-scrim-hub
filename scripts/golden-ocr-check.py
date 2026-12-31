#!/usr/bin/env python3
"""
Golden OCR geometry regression check for PUBG Mobile Black-Yellow Result screenshots.
Reads actual crop constants from src/components/overlay/pubgOcrEngine.js so tests never drift.

Usage:
  python scripts/golden-ocr-check.py [folder_path]
Defaults to ml-trainer/golden_results if no folder is passed.
Exits non-zero if ANY screenshot fails badge, spine, or left/right kill-column margin checks.
"""
import glob
import os
import re
import sys

import numpy as np
from PIL import Image

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENGINE_JS = os.path.join(REPO_ROOT, "src", "components", "overlay", "pubgOcrEngine.js")
DEFAULT_DIR = os.path.join(REPO_ROOT, "ml-trainer", "golden_results")


def read_crop_ratios():
    src = open(ENGINE_JS, encoding="utf-8").read()
    m_start = re.search(r"const kStart = isGoldBg \? ([0-9.]+) : ([0-9.]+);", src)
    m_width = re.search(r"const kWidth = isGoldBg \? ([0-9.]+) : ([0-9.]+);", src)
    if not m_start or not m_width:
        raise RuntimeError("Could not parse kStart/kWidth from pubgOcrEngine.js")
    r_start, l_start = float(m_start.group(1)), float(m_start.group(2))
    r_width, l_width = float(m_width.group(1)), float(m_width.group(2))
    return (l_start, l_start + l_width), (r_start, r_start + r_width)


def check_image(path, left_crop, right_crop):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    arr = np.array(im)

    best = (0, round(w * 0.525), round(h * 0.178), round(h * 0.86))
    for x in range(round(w * 0.40), round(w * 0.62) + 1):
        col = arr[round(h * 0.12) : round(h * 0.92) : 2, x, :]
        mask = (
            (col[:, 0] > 140)
            & (col[:, 1] > 100)
            & (col[:, 2] < 85)
            & ((col[:, 0].astype(int) - col[:, 2].astype(int)) > 75)
        )
        ys = np.where(mask)[0]
        if len(ys) > best[0]:
            best = (len(ys), x, round(h * 0.12) + int(ys[0]) * 2, round(h * 0.12) + int(ys[-1]) * 2)
    cnt, sx, st, sb = best
    min_spine = max(32, round(h * 0.08))
    spine_ok = cnt >= min_spine and (sb - st) >= h * 0.45

    bg = arr[round(h * 0.01) : round(h * 0.22) : 2, round(w * 0.39) : round(w * 0.61) : 2, :]
    badge = int(
        (
            (bg[:, :, 0] > 155)
            & (bg[:, :, 1] > 105)
            & (bg[:, :, 2] < 90)
            & ((bg[:, :, 0].astype(int) - bg[:, :, 2].astype(int)) > 80)
        ).sum()
    )
    badge_ok = badge >= 16

    hud_w = min(w, round(h * 1.88))
    hud_left = round((w - hud_w) / 2)
    rx = sx + 2
    min_rw = round(hud_w * 0.34)
    max_rw = min(w - rx - 4, round(hud_w * 0.49))
    rw = min(w - rx - 4, round(hud_w * 0.445))
    det_rw = 0
    for x in range(max_rw, min_rw - 1, -2):
        if rx + x >= w:
            continue
        col = arr[max(0, st + 12) : min(h, sb - 12) : 6, rx + x, :]
        if len(col) > 0 and (((col[:, 0].astype(int) - col[:, 2].astype(int)) > 14) & (col.mean(axis=1) > 22)).mean() >= 0.45:
            det_rw = x + 2
            break
    if min_rw <= det_rw <= max_rw:
        rw = det_rw
        lx = max(hud_left, sx - 4 - rw)
    else:
        lx = max(hud_left, round(sx - hud_w * 0.435))
    lw = max(80, sx - lx - 4)

    def kill_span(px, pw, height_frac):
        c = arr[st + 15 : st + 15 + int((sb - st) * height_frac), px : px + pw, :]
        bm = ((c[:, :, 0] > 150) & (c[:, :, 1] > 150) & (c[:, :, 2] > 145)).mean(axis=0)
        half = int(pw * 0.50)
        xs = np.where(bm[half:] > 0.03)[0]
        return ((half + int(xs[0])) / pw, (half + int(xs[-1])) / pw) if len(xs) else (-1.0, -1.0)

    l0, l1 = kill_span(lx, lw, 0.40)
    r0, r1 = kill_span(rx, rw, 0.31)
    left_ok = left_crop[0] < l0 and l1 < left_crop[1]
    right_ok = right_crop[0] < r0 and r1 < right_crop[1]
    ok = spine_ok and badge_ok and left_ok and right_ok
    return ok, (w, h, badge, rw, (l0, l1), (r0, r1), spine_ok, badge_ok, left_ok, right_ok)


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_DIR
    if not os.path.isdir(folder):
        print(f"Golden folder not found: {folder}")
        print("Usage: python scripts/golden-ocr-check.py <folder_with_result_screenshots>")
        sys.exit(2)
    files = []
    for ext in ("*.jpg", "*.jpeg", "*.png", "*.webp"):
        files.extend(glob.glob(os.path.join(folder, ext)))
    files = sorted(set(files))
    if not files:
        print(f"No screenshots found in: {folder}")
        sys.exit(2)

    left_crop, right_crop = read_crop_ratios()
    print(f"Parsed pubgOcrEngine.js crops -> L={left_crop[0]:.3f}..{left_crop[1]:.3f}, R={right_crop[0]:.3f}..{right_crop[1]:.3f}")
    failed = 0
    for f in files:
        ok, info = check_image(f, left_crop, right_crop)
        w, h, badge, rw, (l0, l1), (r0, r1), sp, bg, lo, ro = info
        tag = "PASS" if ok else "FAIL"
        if not ok:
            failed += 1
        print(f"  [{tag}] {os.path.basename(f):32s} {w}x{h} rw={rw:3d} badge={badge:4d} L={l0:.3f}..{l1:.3f} R={r0:.3f}..{r1:.3f}")
    print(f"\nResult: {len(files) - failed}/{len(files)} PASS ({failed} FAIL)")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
