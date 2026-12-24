"""Local-only multilingual IGN Bootstrap sidecar for ScrimHub (RapidOCR PP-OCRv4 ONNX).

Runs strictly on 127.0.0.1:4178 so Phase 1 (IGN Bootstrap) reads CJK/Katakana/diacritic/symbol
IGNs (~18.7 ms/row in rec-only mode) WITHOUT touching Phase 2 (Tesseract live kill tracking).

Start:
    py scripts/ign-ocr-sidecar.py
"""
from __future__ import annotations

import base64
import json
import re
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

import cv2
import numpy as np
from rapidocr_onnxruntime import RapidOCR

HOST = "127.0.0.1"
PORT = 4178

print("[IGN-SIDECAR] Loading RapidOCR PP-OCRv4 ONNX...")
_t0 = time.perf_counter()
ENGINE = RapidOCR()
print(f"[IGN-SIDECAR] Ready in {(time.perf_counter() - _t0) * 1000:.0f} ms on http://{HOST}:{PORT}")

_CLAHE = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))


def _decode_image(data_url_or_b64: str) -> np.ndarray:
    raw = data_url_or_b64.split(",", 1)[1] if "," in data_url_or_b64 else data_url_or_b64
    buf = np.frombuffer(base64.b64decode(raw), dtype=np.uint8)
    img = cv2.imdecode(buf, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Invalid image payload")
    return img


def _enhance_dimmed(bgr: np.ndarray) -> np.ndarray:
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    l2 = _CLAHE.apply(l_ch)
    return cv2.cvtColor(cv2.merge((l2, a_ch, b_ch)), cv2.COLOR_LAB2BGR)


def _clean_ign(txt: str) -> str:
    s = str(txt or "").strip()
    # Collapse spurious space between single CJK/ASCII glyphs ONLY when spaced out (e.g. "f a r a h" -> "farah")
    if re.fullmatch(r"(?:[A-Za-z0-9]\s+){2,}[A-Za-z0-9]", s):
        s = re.sub(r"\s+", "", s)
    # Remove leading/trailing HUD bleed characters
    s = re.sub(r"^(?:elims?|lims?|elms?)[\s|/:.-]+", "", s, flags=re.IGNORECASE).strip()
    # Drop pure digits or empty noise
    if len(s) < 2 or not any(ch.isalpha() for ch in s):
        return ""
    return s


def _ascii_anchor(ign: str) -> str:
    return re.sub(r"[^A-Za-z0-9]", "", ign).upper()


def _bootstrap_cards(img: np.ndarray, cards: list[dict]) -> tuple[list[dict], float]:
    h_img, w_img = img.shape[:2]
    results = []
    t_start = time.perf_counter()

    for card in cards:
        slot = card.get("slot")
        cx = float(card.get("x", 0))
        cy = float(card.get("y", 0))
        cw = float(card.get("w", 0))
        ch = float(card.get("h", 0))
        is_dimmed = bool(card.get("isDimmed", False))
        bands = card.get("bands") or []

        if cw < 20 or ch < 20:
            continue

        # Strictly crop the IGN column (starts past slot badge, stops before /X Eliminations)
        ix0 = max(0, min(w_img - 1, int(round(cx + cw * 0.138))))
        ix1 = max(ix0 + 1, min(w_img, int(round(cx + cw * 0.695))))

        if not bands:
            # Fallback: split card height evenly into 4 rows
            row_h = ch / 4.0
            bands = [{"y": cy + i * row_h, "h": row_h} for i in range(4)]

        players = []
        for row_idx, band in enumerate(bands[:4]):
            by0 = max(0, min(h_img - 1, int(round(float(band.get("y", cy)) - 2))))
            by1 = max(by0 + 1, min(h_img, int(round(float(band.get("y", cy)) + float(band.get("h", ch / 4)) + 2))))
            # Row 4 Elims Badge Occlusion Fallback: on dimmed OUT cards, skip the circular Elims stamp at left
            row4_occluded = bool(is_dimmed and row_idx == 3)
            dyn_r4_x = card.get("row4StartX")
            if row4_occluded and isinstance(dyn_r4_x, (int, float)) and dyn_r4_x > cx:
                row_ix0 = max(0, min(w_img - 1, int(round(float(dyn_r4_x)))))
            elif row4_occluded:
                row_ix0 = max(0, min(w_img - 1, int(round(cx + cw * 0.22))))
            else:
                row_ix0 = ix0
            strip = img[by0:by1, row_ix0:ix1]
            if strip.size == 0 or strip.shape[0] < 6 or strip.shape[1] < 12:
                continue

            # CLAHE ONLY on dimmed OUT cards so bright cards never suffer background bleed
            proc = _enhance_dimmed(strip) if is_dimmed else strip
            # Upscale tiny rows gently for sharper CJK/diacritic glyph separation
            if proc.shape[0] < 32:
                scale = 32.0 / max(1, proc.shape[0])
                proc = cv2.resize(proc, (0, 0), fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)

            res, _ = ENGINE(proc, use_det=False, use_cls=False)
            best_txt = ""
            best_conf = 0.0
            if res and len(res) > 0:
                first = res[0]
                if isinstance(first, (list, tuple)) and len(first) >= 2:
                    best_txt = str(first[0] or "").strip()
                    best_conf = float(first[1] or 0.0)

            cleaned = _clean_ign(best_txt)
            if not cleaned:
                # Quick retry with mild CLAHE if raw returned nothing/noise on a semi-dim row
                if not is_dimmed:
                    alt = _enhance_dimmed(strip)
                    res2, _ = ENGINE(alt, use_det=False, use_cls=False)
                    if res2 and len(res2) > 0 and isinstance(res2[0], (list, tuple)) and len(res2[0]) >= 2:
                        cleaned = _clean_ign(str(res2[0][0] or ""))
                        best_conf = float(res2[0][1] or 0.0)

            if cleaned:
                players.append({
                    "rowIndex": row_idx,
                    "ign": cleaned,
                    "raw": best_txt,
                    "conf": round(best_conf, 3),
                    "anchor": _ascii_anchor(cleaned),
                    "row4Occluded": row4_occluded,
                })

        if players:
            results.append({"slot": slot, "players": players})

    total_ms = (time.perf_counter() - t_start) * 1000.0
    return results, round(total_ms, 1)


class Handler(BaseHTTPRequestHandler):
    def _set_cors(self):
        origin = self.headers.get("Origin") or ""
        if (
            not origin
            or re.match(r"^https?://(127\.0\.0\.1|localhost|tauri\.localhost)(:\d+)?$", origin, re.I)
            or origin.startswith("https://scrim.rykhor.my")
        ):
            self.send_header("Access-Control-Allow-Origin", origin or "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _send_json(self, code: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._set_cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._set_cors()
        self.end_headers()

    def do_GET(self):
        if self.path.startswith("/health"):
            return self._send_json(200, {"ok": True, "engine": "rapidocr_ppocrv4", "port": PORT})
        return self._send_json(404, {"ok": False, "error": "Not found"})

    def do_POST(self):
        if self.path != "/bootstrap-igns":
            return self._send_json(404, {"ok": False, "error": "Not found"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            body = json.loads(raw.decode("utf-8"))
            img = _decode_image(body["imageBase64"])
            cards = body.get("cards") or []
            results, total_ms = _bootstrap_cards(img, cards)
            return self._send_json(200, {"ok": True, "results": results, "totalMs": total_ms})
        except Exception as exc:
            return self._send_json(400, {"ok": False, "error": str(exc)})

    def log_message(self, fmt, *args):
        print(f"[IGN-SIDECAR] {fmt % args}")


if __name__ == "__main__":
    HTTPServer((HOST, PORT), Handler).serve_forever()
