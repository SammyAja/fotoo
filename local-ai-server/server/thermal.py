"""Optimasi thermal: brightness/contrast, dithering (Floyd-Steinberg, Atkinson, threshold), estimasi beban cetak.
Algoritmanya sama dengan versi JavaScript di browser agar preview konsisten."""
import numpy as np

try:  # opsional: mempercepat error diffusion
    from numba import njit
except Exception:  # pragma: no cover
    def njit(f=None, **_):
        return f if f else (lambda g: g)


@njit(cache=True)
def _diffuse(a, t, atkinson):
    h, w = a.shape
    out = np.zeros((h, w), np.uint8)
    for y in range(h):
        for x in range(w):
            old = a[y, x]
            nv = 0.0 if old < t else 255.0
            out[y, x] = 0 if nv else 1
            e = old - nv
            if atkinson:
                e8 = e / 8.0
                if x + 1 < w: a[y, x + 1] += e8
                if x + 2 < w: a[y, x + 2] += e8
                if y + 1 < h:
                    if x > 0: a[y + 1, x - 1] += e8
                    a[y + 1, x] += e8
                    if x + 1 < w: a[y + 1, x + 1] += e8
                if y + 2 < h: a[y + 2, x] += e8
            else:
                if x + 1 < w: a[y, x + 1] += e * 7 / 16
                if y + 1 < h:
                    if x > 0: a[y + 1, x - 1] += e * 3 / 16
                    a[y + 1, x] += e * 5 / 16
                    if x + 1 < w: a[y + 1, x + 1] += e / 16
    return out


def tone(g: np.ndarray, brightness=0.0, contrast=0.0) -> np.ndarray:
    cc = min(contrast * 2.55, 250)
    f = (259 * (cc + 255)) / (255 * (259 - cc))
    return np.clip(f * (g + brightness * 2.55 - 128) + 128, 0, 255)


def dither(g: np.ndarray, mode: str, threshold: float) -> np.ndarray:
    """Mengembalikan array 0/1 (1 = hitam)."""
    if mode == "threshold":
        return (g < threshold).astype(np.uint8)
    return _diffuse(g.astype(np.float64).copy(), float(threshold), mode == "atkinson")


def density(bits: np.ndarray, density_setting=8, dpi=203) -> dict:
    h, w = bits.shape
    cov = float(bits.mean())
    row = bits.mean(axis=1)
    hb, wb = h // 8, w // 8
    blocks = bits[:hb * 8, :wb * 8].reshape(hb, 8, wb, 8).all(axis=(1, 3)) if hb and wb else np.zeros((1, 1), bool)
    solid = float(blocks.mean())
    longest = 0
    for r in bits:  # garis hitam terpanjang per baris
        if r.any():
            d = np.diff(np.concatenate(([0], r, [0])))
            runs = np.flatnonzero(d == -1) - np.flatnonzero(d == 1)
            longest = max(longest, int(runs.max()))
    load = cov * density_setting / 15
    level = "ringan" if load < 0.12 and solid < 0.08 else "sedang" if load < 0.25 and solid < 0.2 else "tinggi"
    return {"coverage": cov, "solid_block_share": solid, "max_row_coverage": float(row.max()),
            "longest_run_mm": longest / dpi * 25.4, "level": level,
            "note": "Perkiraan heuristik, bukan jaminan keamanan thermal head."}
