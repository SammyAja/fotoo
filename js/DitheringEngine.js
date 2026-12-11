// Semua fungsi menerima grayscale (0-255) dan mengembalikan Uint8Array: 1 = titik hitam, 0 = putih.
export const MODES = {
  floyd: 'Floyd-Steinberg', atkinson: 'Atkinson', normal: 'Threshold B&W', high: 'High Contrast',
  ordered: 'Ordered Dithering', halftone: 'Halftone',
};

export function threshold(g, w, h, t = 128) {
  const o = new Uint8Array(w * h);
  for (let i = 0; i < o.length; i++) o[i] = g[i] < t ? 1 : 0;
  return o;
}

export function floyd(g, w, h, t = 128) {
  const a = Float32Array.from(g), o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, old = a[i], nv = old < t ? 0 : 255, e = old - nv;
    o[i] = nv ? 0 : 1;
    if (x + 1 < w) a[i + 1] += (e * 7) / 16;
    if (y + 1 < h) {
      if (x > 0) a[i + w - 1] += (e * 3) / 16;
      a[i + w] += (e * 5) / 16;
      if (x + 1 < w) a[i + w + 1] += e / 16;
    }
  }
  return o;
}

// Atkinson: hanya 6/8 error disebar, hasil lebih kontras dan bersih di area terang.
export function atkinson(g, w, h, t = 128) {
  const a = Float32Array.from(g), o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, old = a[i], nv = old < t ? 0 : 255, e = (old - nv) / 8;
    o[i] = nv ? 0 : 1;
    if (x + 1 < w) a[i + 1] += e;
    if (x + 2 < w) a[i + 2] += e;
    if (y + 1 < h) { if (x > 0) a[i + w - 1] += e; a[i + w] += e; if (x + 1 < w) a[i + w + 1] += e; }
    if (y + 2 < h) a[i + 2 * w] += e;
  }
  return o;
}

const BAYER = (() => {
  let m = [[0]];
  for (let n = 1; n < 8; n *= 2) {
    const k = m.length, q = [[0, 2], [3, 1]], nm = [];
    for (let y = 0; y < k * 2; y++) {
      nm.push([]);
      for (let x = 0; x < k * 2; x++) nm[y][x] = m[y % k][x % k] * 4 + q[y >= k ? 1 : 0][x >= k ? 1 : 0];
    }
    m = nm;
  }
  return m; // 8x8, nilai 0..63
})();

export function ordered(g, w, h, t = 128) {
  const o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const thr = ((BAYER[y & 7][x & 7] + 0.5) / 64) * 255 + (t - 128);
    o[y * w + x] = g[y * w + x] < thr ? 1 : 0;
  }
  return o;
}

// Titik halftone miring 45 derajat; ukuran titik mengikuti kegelapan foto.
export function halftone(g, w, h, cell = 6) {
  const o = new Uint8Array(w * h), c = Math.SQRT1_2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = ((x + y) * c) / cell, v = ((y - x) * c) / cell;
    const cu = Math.floor(u) + 0.5, cv = Math.floor(v) + 0.5;
    const sx = Math.min(w - 1, Math.max(0, Math.round((cu - cv) * cell * c)));
    const sy = Math.min(h - 1, Math.max(0, Math.round((cu + cv) * cell * c)));
    const d = 1 - g[sy * w + sx] / 255;
    const r = d <= 0.78 ? Math.sqrt(d / Math.PI) : 0.5 + ((d - 0.78) / 0.22) * 0.22;
    o[y * w + x] = Math.hypot(u - cu, v - cv) < r ? 1 : 0;
  }
  return o;
}

export function run(mode, g, w, h, s) {
  switch (mode) {
    case 'normal': case 'high': return threshold(g, w, h, s.threshold);
    case 'atkinson': return atkinson(g, w, h, s.threshold);
    case 'ordered': return ordered(g, w, h, s.threshold);
    case 'halftone': return halftone(g, w, h);
    default: return floyd(g, w, h, s.threshold);
  }
}
