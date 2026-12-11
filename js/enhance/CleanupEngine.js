// Pembersih foto grayscale lokal untuk thermal print. Subjek (mask tinggi) dijaga detailnya,
// background (mask rendah) dibersihkan lebih kuat. Bukan model neural dan tidak menjamin semua noise hilang.
import { boxMean } from './SubjectMask.js';

export const LEVELS = {
  light:    { label: 'Light Cleanup',    r: 2, srBg: 18, srSubj: 10, ss: 1.5, speck: 40, flatten: 0.15, lift: 0.0,  floor: 40 },
  balanced: { label: 'Balanced Cleanup', r: 3, srBg: 30, srSubj: 12, ss: 2.0, speck: 30, flatten: 0.4,  lift: 0.12, floor: 80 },
  strong:   { label: 'Strong Cleanup',   r: 4, srBg: 50, srSubj: 14, ss: 2.5, speck: 22, flatten: 0.7,  lift: 0.3,  floor: 130 },
};

const LUT = Float32Array.from({ length: 1025 }, (_, i) => Math.exp(-i / 128));
const clamp = v => (v < 0 ? 0 : v > 255 ? 255 : v);

// Bilateral: halus di area datar, menahan tepi. Rentang (sigma) kecil di subjek = detail wajah tidak ikut diratakan.
function bilateral(g, w, h, mask, P) {
  const out = new Float32Array(g.length), r = P.r, side = 2 * r + 1, sp = new Float32Array(side * side);
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) sp[(dy + r) * side + dx + r] = Math.exp(-(dx * dx + dy * dy) / (2 * P.ss * P.ss));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, c = g[i], sr = P.srBg + (P.srSubj - P.srBg) * mask[i], inv = 1 / (2 * sr * sr);
    let sum = 0, ws = 0;
    for (let dy = -r; dy <= r; dy++) {
      const ny = y + dy; if (ny < 0 || ny >= h) continue;
      for (let dx = -r; dx <= r; dx++) {
        const nx = x + dx; if (nx < 0 || nx >= w) continue;
        const v = g[ny * w + nx], d = v - c, e = d * d * inv;
        if (e >= 8) continue;
        const wt = sp[(dy + r) * side + dx + r] * LUT[(e * 128) | 0];
        sum += wt * v; ws += wt;
      }
    }
    out[i] = ws ? sum / ws : c;
  }
  return out;
}

// Titik gelap kecil di background diganti nilai median sekitarnya.
function removeSpecks(v, w, h, mask, T) {
  const out = Float32Array.from(v), win = new Float32Array(25);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, bw = 1 - mask[i];
    if (bw < 0.05) continue;
    let k = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const a = v[(y + dy) * w + x + dx]; let j = k++;
      while (j > 0 && win[j - 1] > a) { win[j] = win[j - 1]; j--; }
      win[j] = a;
    }
    const med = win[12];
    if (v[i] < med - T) out[i] = v[i] + (med - v[i]) * bw;
  }
  return out;
}

export function cleanup(g, w, h, mask, { level = 'balanced', bg = 'clean' } = {}) {
  const P = LEVELS[level] || LEVELS.balanced, n = g.length;
  let v = removeSpecks(bilateral(g, w, h, mask, P), w, h, mask, P.speck);

  // Ratakan tekstur background memakai rata-rata yang hanya dihitung dari piksel background (tanpa halo dari subjek).
  const bgW = new Float32Array(n), bgV = new Float32Array(n);
  for (let i = 0; i < n; i++) { bgW[i] = 1 - mask[i]; bgV[i] = v[i] * bgW[i]; }
  const num = boxMean(bgV, w, h, 12), den = boxMean(bgW, w, h, 12);
  for (let i = 0; i < n; i++) {
    const b = 1 - mask[i];
    if (b <= 0) continue;
    if (den[i] > 0.02) v[i] += (num[i] / den[i] - v[i]) * P.flatten * b;
    if (v[i] < P.floor) v[i] += (P.floor - v[i]) * 0.8 * b;      // kurangi area hitam pekat di background
    v[i] += (255 - v[i]) * (bg === 'white' ? 1 : P.lift) * b;
    v[i] = clamp(v[i]);
  }

  let sd = 0, sc = 0, bd = 0, bc = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(v[i] - g[i]);
    if (mask[i] > 0.7) { sd += d; sc++; } else if (mask[i] < 0.3) { bd += d; bc++; }
  }
  return { out: v, stats: { subject: sc ? sd / sc : 0, background: bc ? bd / bc : 0, label: P.label } };
}
