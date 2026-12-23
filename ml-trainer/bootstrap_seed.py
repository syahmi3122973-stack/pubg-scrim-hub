"""
Bootstrap Seed Dataset Generator for ScrimHub PUBG Mobile Micro-CNN.

Creates condensed esports-style digit crops (0..9) + slash/noise crops (10_noise)
so `train_model.py` can immediately produce a usable `pubg_digits_v1.onnx` without
hours of manual labeling. Replace/append real scrim crops from `AI Dataset Labeler`
and re-run `Train-AI-Model.bat` to push accuracy past 99.5%+.
"""

from __future__ import annotations

import argparse
from pathlib import Path
import random

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

WINDOWS_FONTS = [
    r"C:\Windows\Fonts\impact.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    r"C:\Windows\Fonts\bahnschrift.ttf",
    r"C:\Windows\Fonts\calibrib.ttf",
    r"C:\Windows\Fonts\consolab.ttf",
    r"C:\Windows\Fonts\segoeui.ttf",
    r"C:\Windows\Fonts\tahoma.ttf",
]


def load_fonts() -> list[ImageFont.FreeTypeFont | ImageFont.ImageFont]:
    loaded = []
    for fp in WINDOWS_FONTS:
        p = Path(fp)
        if p.is_file():
            for size in (22, 26, 30, 34):
                try:
                    loaded.append(ImageFont.truetype(str(p), size))
                except OSError:
                    pass
    if not loaded:
        loaded.append(ImageFont.load_default())
    return loaded


def render_digit_crop(
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    rng: random.Random,
    colored_slot: bool = False,
    dimmed: bool = False,
) -> np.ndarray:
    canvas = Image.new("RGB", (48, 48), (rng.randint(8, 28), rng.randint(10, 30), rng.randint(12, 34)))
    draw = ImageDraw.Draw(canvas)

    if colored_slot:
        palette = [
            (70, 230, 255),   # cyan
            (255, 210, 65),   # gold
            (255, 95, 95),    # red
            (190, 120, 255),  # purple
            (90, 240, 140),   # green
            (225, 225, 235),  # white-grey
        ]
        fg = rng.choice(palette)
    else:
        lum = rng.randint(120, 175) if dimmed else rng.randint(215, 255)
        fg = (lum, lum, min(255, lum + rng.randint(-6, 6)))

    bbox = draw.textbbox((0, 0), text, font=font)
    tw = max(1, bbox[2] - bbox[0])
    th = max(1, bbox[3] - bbox[1])
    ox = (48 - tw) // 2 - bbox[0] + rng.randint(-2, 2)
    oy = (48 - th) // 2 - bbox[1] + rng.randint(-2, 2)
    draw.text((ox, oy), text, fill=fg, font=font)

    arr = np.array(canvas, dtype=np.uint8)
    # Slight horizontal condense to mimic PUBG Mobile spectator font aspect ratio
    condense = rng.uniform(0.68, 0.92)
    cw = max(10, int(48 * condense))
    arr = cv2.resize(arr, (cw, 48), interpolation=cv2.INTER_AREA)

    # Tight foreground crop with small padding
    gray = arr.max(axis=2)
    ys, xs = np.where(gray > 45)
    if len(xs) > 0 and len(ys) > 0:
        x0 = max(0, int(xs.min()) - rng.randint(1, 3))
        x1 = min(arr.shape[1], int(xs.max()) + rng.randint(2, 4))
        y0 = max(0, int(ys.min()) - rng.randint(1, 3))
        y1 = min(arr.shape[0], int(ys.max()) + rng.randint(2, 4))
        arr = arr[y0:y1, x0:x1]
    return arr


def render_noise_crop(rng: random.Random) -> np.ndarray:
    arr = np.full((28, 20, 3), rng.randint(12, 34), dtype=np.uint8)
    kind = rng.choice(["slash", "edge", "flare", "speck"])
    if kind == "slash":
        cv2.line(
            arr,
            (rng.randint(12, 18), rng.randint(2, 6)),
            (rng.randint(2, 8), rng.randint(21, 26)),
            (rng.randint(140, 235),) * 3,
            thickness=rng.randint(1, 2),
        )
    elif kind == "edge":
        x = rng.choice([0, 1, 17, 18])
        cv2.line(arr, (x, 0), (x, 27), (rng.randint(110, 220),) * 3, thickness=rng.randint(1, 2))
    elif kind == "flare":
        cv2.circle(arr, (rng.randint(4, 16), rng.randint(4, 24)), rng.randint(4, 9), (240, 130, 50), -1)
        arr = cv2.GaussianBlur(arr, (5, 5), 0)
    else:
        for _ in range(rng.randint(1, 4)):
            px = rng.randint(2, 17)
            py = rng.randint(2, 25)
            arr[py : py + 2, px : px + 2] = rng.randint(90, 220)
    return arr


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate seed PUBG-style digit crops for initial ONNX training")
    parser.add_argument("--out", type=Path, default=Path("./raw_dataset"))
    parser.add_argument("--per-class", type=int, default=36)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    rng = random.Random(2026)
    fonts = load_fonts()

    for cls_idx in range(11):
        folder_name = "10_noise" if cls_idx == 10 else str(cls_idx)
        cls_dir = args.out / folder_name
        cls_dir.mkdir(parents=True, exist_ok=True)
        existing = list(cls_dir.glob("*.png"))
        if existing and not args.force:
            print(f"[skip] {folder_name}: {len(existing)} real samples already present")
            continue

        for i in range(args.per_class):
            if cls_idx == 10:
                crop = render_noise_crop(rng)
            else:
                crop = render_digit_crop(
                    str(cls_idx),
                    rng.choice(fonts),
                    rng,
                    colored_slot=(i % 3 == 0),
                    dimmed=(i % 4 == 1),
                )
            out_file = cls_dir / f"seed_{cls_idx}_{i:03d}.png"
            cv2.imwrite(str(out_file), cv2.cvtColor(crop, cv2.COLOR_RGB2BGR))
        print(f"[gen ] {folder_name}: {args.per_class} seed crops written")


if __name__ == "__main__":
    main()
