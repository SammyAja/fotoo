"""AI Advanced Cleanup: denoise neural dengan kekuatan berbeda untuk subjek dan background, lalu pembersihan background."""
import cv2
import numpy as np

from .denoise import denoise

LEVELS = {
    "light":    dict(label="Light Cleanup",    den_subj=0.15, den_bg=0.60, speck=40, flatten=0.15, lift=0.00, floor=40),
    "balanced": dict(label="Balanced Cleanup", den_subj=0.30, den_bg=0.85, speck=30, flatten=0.40, lift=0.12, floor=80),
    "strong":   dict(label="Strong Cleanup",   den_subj=0.45, den_bg=1.00, speck=22, flatten=0.70, lift=0.30, floor=130),
}


def advanced_cleanup(gray_u8: np.ndarray, mask: np.ndarray, level: str = "balanced", bg: str = "clean"):
    """gray_u8: HxW uint8 (hasil edit manual). mask: HxW float32 0-1 (1 = subjek)."""
    P = LEVELS.get(level, LEVELS["balanced"])
    g = gray_u8.astype(np.float32)
    m = mask.astype(np.float32)
    den, info = denoise(gray_u8)

    # Subjek dijaga: hanya sedikit dicampur dengan hasil denoise. Background dicampur penuh.
    a = P["den_subj"] + (P["den_bg"] - P["den_subj"]) * (1 - m)
    v = g * (1 - a) + den * a

    # Titik gelap kecil di background -> nilai median sekitarnya
    med = cv2.medianBlur(np.clip(v, 0, 255).astype(np.uint8), 5).astype(np.float32)
    speck = v < med - P["speck"]
    v = np.where(speck, v + (med - v) * (1 - m), v)

    # Ratakan tekstur background memakai rata-rata yang hanya dihitung dari piksel background (tanpa halo)
    bw = 1 - m
    num = cv2.blur(v * bw, (25, 25))
    den_w = cv2.blur(bw, (25, 25))
    bgmean = np.where(den_w > 0.02, num / np.maximum(den_w, 1e-6), v)
    v = v + (bgmean - v) * P["flatten"] * bw
    v = np.where(v < P["floor"], v + (P["floor"] - v) * 0.8 * bw, v)  # kurangi area hitam pekat di background

    if bg == "white":
        alpha = np.clip((m - 0.08) / 0.84, 0, 1)  # perketat tepi sedikit agar tidak ada pinggiran abu-abu
        v = v * alpha + 255.0 * (1 - alpha)
    else:
        v = v + (255.0 - v) * P["lift"] * bw
    v = np.clip(v, 0, 255)

    diff = np.abs(v - g)
    subj, back = m > 0.7, m < 0.3
    stats = {"label": P["label"], "subject": float(diff[subj].mean()) if subj.any() else 0.0,
             "background": float(diff[back].mean()) if back.any() else 0.0, "denoise_model": "DnCNN gray blind"}
    return v.astype(np.uint8), stats, info
