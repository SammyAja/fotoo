"""Denoising neural (DnCNN grayscale blind) via ONNX Runtime. Gambar besar diproses per tile agar VRAM aman."""
import numpy as np

from .models import manager

TILE, OVERLAP = 1024, 24


def _run(sess, tile: np.ndarray) -> np.ndarray:
    return sess.run(None, {sess.get_inputs()[0].name: tile[None, None]})[0][0, 0]


def denoise(gray_u8: np.ndarray):
    """gray_u8: HxW uint8. Mengembalikan (float32 0-255, info)."""
    h, w = gray_u8.shape
    x = gray_u8.astype(np.float32) / 255.0

    def feed(sess):
        if h * w <= TILE * TILE * 2:
            return _run(sess, x)
        out = np.zeros_like(x)
        for y0 in range(0, h, TILE):
            for x0 in range(0, w, TILE):
                ya, yb = max(0, y0 - OVERLAP), min(h, y0 + TILE + OVERLAP)
                xa, xb = max(0, x0 - OVERLAP), min(w, x0 + TILE + OVERLAP)
                r = _run(sess, np.ascontiguousarray(x[ya:yb, xa:xb]))
                out[y0:min(h, y0 + TILE), x0:min(w, x0 + TILE)] = r[y0 - ya:y0 - ya + min(TILE, h - y0), x0 - xa:x0 - xa + min(TILE, w - x0)]
        return out

    out, info = manager.run("dncnn", feed)
    return np.clip(out, 0, 1) * 255.0, info
