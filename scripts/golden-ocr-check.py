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

    # Mirror findResultGoldSpine() from pubgOcrEngine.js (longest contiguous run rejects PUBG logo bleed)
    y0, y1 = round(h * 0.12), round(h * 0.92)
    max_gap = max(8, round(h * 0.018))
    best = (0, 0, round(w * 0.525), round(h * 0.178), round(h * 0.86))
    for x in range(round(w * 0.40), round(w * 0.62) + 1):
        col = arr[y0 : y1 + 1 : 2, x, :]
        mask = (
            (col[:, 0] > 140)
            & (col[:, 1] > 100)
            & (col[:, 2] < 85)
            & ((col[:, 0].astype(int) - col[:, 2].astype(int)) > 75)
        )
        ys = np.where(mask)[0]
        if not len(ys):
            continue
        run_s = last = y0 + int(ys[0]) * 2
        rh = 1
        br = bh = 0
        bt = bb = run_s
        for idx in ys[1:]:
            y = y0 + int(idx) * 2
            if y - last > max_gap:
                run_s = y
                rh = 1
            else:
                rh += 1
            last = y
            sp = last - run_s
            if sp > br or (sp == br and rh > bh):
                br, bh, bt, bb = sp, rh, run_s, last
        if br > best[0] or (br == best[0] and bh > best[1]):
            best = (br, bh, x, bt, bb)
    _run, cnt, sx, st, sb = best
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
    rx = sx + 2
    min_rw = round(hud_w * 0.24)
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
        approx_lw = round(rw * 1.155)
        lx = max(0, sx - 4 - approx_lw)
        l_min = max(0, round(sx - 4 - rw * 1.26))
        l_max = max(l_min, round(sx - 4 - rw * 1.05))
        l_y0 = max(0, st + 6)
        l_y1 = min(h, st + round(max(120, sb - st) * 0.4))
        for x in range(l_min, l_max + 1):
            col = arr[l_y0:l_y1:4, x, :]
            if len(col) > 0 and (((col[:, 0].astype(int) - col[:, 2].astype(int)) > 16) & (col.mean(axis=1) > 18)).mean() >= 0.55:
                lx = x
                break
    else:
        lx = max(0, round(sx - hud_w * 0.435))
    lw = max(80, sx - lx - 4)

    def kill_span(px, pw, height_frac):
        c = arr[st + 15 : st + 15 + int((sb - st) * height_frac), px : px + pw, :]
        half = int(pw * 0.50)
        for thr in ((150, 150, 145), (120, 120, 110)):
            bm = ((c[:, :, 0] > thr[0]) & (c[:, :, 1] > thr[1]) & (c[:, :, 2] > thr[2])).mean(axis=0)
            xs = np.where(bm[half:] > 0.03)[0]
            if len(xs):
                return ((half + int(xs[0])) / pw, (half + int(xs[-1])) / pw)
        return (-1.0, -1.0)

    l0, l1 = kill_span(lx, lw, 0.40)
    r0, r1 = kill_span(rx, rw, 0.31)
    # Also ensure right kill crop stays completely clear of any white vertical scrollbar strip
    sb_x0 = rx + int(rw * right_crop[0])
    sb_x1 = rx + int(rw * right_crop[1])
    sb_strip = arr[st + 15 : sb - 15, max(sb_x0, sb_x1 - max(2, round(rw * 0.015))) : sb_x1, :]
    scrollbar_hit = (
        sb_strip.size > 0
        and ((sb_strip[:, :, 0] > 210) & (sb_strip[:, :, 1] > 210) & (sb_strip[:, :, 2] > 210)).mean() > 0.05
    )
    left_ok = left_crop[0] < l0 and l1 < left_crop[1]
    right_ok = right_crop[0] < r0 and r1 < right_crop[1] and not scrollbar_hit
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
