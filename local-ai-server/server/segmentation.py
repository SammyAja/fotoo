"""Segmentasi subjek (BiRefNet / ISNet via ONNX Runtime). Mengembalikan alpha 0-255 seukuran gambar asli."""
import cv2
import numpy as np

from . import config
from .models import ModelError, manager

_MEAN = np.array([0.485, 0.456, 0.406], np.float32)
_STD = np.array([0.229, 0.224, 0.225], np.float32)


def pick_model(requested: str | None) -> str:
    if requested:
        if requested not in config.MODELS or config.MODELS[requested]["kind"] != "seg":
            raise ModelError(f"Model segmentasi '{requested}' tidak dikenal")
        return requested
    for n in [config.DEFAULT_SEG, *config.SEG_FALLBACK]:
        if n in config.MODELS and config.model_path(n):
            return n
    raise ModelError("Belum ada model segmentasi. Jalankan setup.bat (atau tools/download_models.py birefnet-lite).")


def segment(bgr: np.ndarray, requested: str | None = None):
    name = pick_model(requested)
    cfg = config.MODELS[name]
    h, w = bgr.shape[:2]
    s = cfg["input"]
    rgb = cv2.cvtColor(bgr[:, :, :3], cv2.COLOR_BGR2RGB)
    x = cv2.resize(rgb, (s, s), interpolation=cv2.INTER_AREA if max(h, w) > s else cv2.INTER_LINEAR).astype(np.float32) / 255.0
    x = ((x - _MEAN) / (_STD if cfg["norm"] else 1.0)).transpose(2, 0, 1)[None].astype(np.float32)

    def feed(sess):
        return sess.run(None, {sess.get_inputs()[0].name: x})

    outs, info = manager.run(name, feed)
    p = outs[0][0, 0].astype(np.float32)
    if p.min() < 0 or p.max() > 1:  # keluaran berupa logit
        p = 1.0 / (1.0 + np.exp(-p))
    if not cfg["norm"]:  # ISNet: normalisasi min-max seperti implementasi rembg
        p = (p - p.min()) / max(1e-6, p.max() - p.min())
    alpha = cv2.resize(p, (w, h), interpolation=cv2.INTER_LINEAR)
    return (np.clip(alpha, 0, 1) * 255).astype(np.uint8), info
