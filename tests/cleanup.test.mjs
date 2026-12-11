// Jalankan: node tests/cleanup.test.mjs  (gambar sintetis: subjek terang dengan "mata" gelap di background berisik)
import assert from 'node:assert/strict';
import { estimateSubject, finalizeMask, applyEdits } from '../js/enhance/SubjectMask.js';
import { cleanup } from '../js/enhance/CleanupEngine.js';
import { atkinson } from '../js/DitheringEngine.js';
import { estimateDensity } from '../js/PrintDensity.js';
import { adjust } from '../js/ImageProcessor.js';

let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const w = 200, h = 260, g = new Float32Array(w * h), truth = new Uint8Array(w * h);
const eyes = [[80, 110], [120, 110]];
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const i = y * w + x, inFace = ((x - 100) / 55) ** 2 + ((y - 130) / 80) ** 2 < 1;
  truth[i] = inFace ? 1 : 0;
  let v = inFace ? 200 : 120 + (rnd() - 0.5) * 50;
  if (!inFace && rnd() < 0.03) v = 20;                                  // titik hitam di background
  if (eyes.some(([ex, ey]) => (x - ex) ** 2 + (y - ey) ** 2 < 36)) v = 30; // detail penting di subjek
  g[i] = v;
}
const bin = estimateSubject(g, w, h, null, 50);
let inside = 0, tin = 0, leak = 0, tout = 0;
for (let i = 0; i < w * h; i++) { if (truth[i]) { tin++; inside += bin[i]; } else { tout++; leak += bin[i]; } }
assert(inside / tin > 0.9, `subjek terdeteksi ${(inside / tin).toFixed(2)}`);
assert(leak / tout < 0.05, `kebocoran ${(leak / tout).toFixed(2)}`);

const mask = finalizeMask(bin, w, h, { grow: 0, feather: 4 });
const std = (arr, sel) => { let s = 0, s2 = 0, c = 0; for (let i = 0; i < arr.length; i++) if (sel(i)) { s += arr[i]; s2 += arr[i] ** 2; c++; } const m = s / c; return Math.sqrt(s2 / c - m * m); };
const bgSel = i => !truth[i] && mask[i] < 0.05 && (i % w < 20 || i % w > 180);
for (const level of ['light', 'balanced', 'strong']) {
  const { out, stats } = cleanup(g, w, h, mask, { level });
  const eye = out[110 * w + 80];
  console.log(level.padEnd(8), 'subjek', stats.subject.toFixed(2), 'bg', stats.background.toFixed(1), 'std bg', std(g, bgSel).toFixed(1), '->', std(out, bgSel).toFixed(1), 'mata', eye.toFixed(0));
  assert(stats.subject < 4, 'subjek berubah terlalu banyak');
  assert(eye < 90, 'detail mata hilang');
  assert(std(out, bgSel) < std(g, bgSel) * 0.7, 'noise background tidak berkurang');
  assert(stats.background > stats.subject, 'background harus berubah lebih banyak dari subjek');
}
const white = cleanup(g, w, h, mask, { level: 'balanced', bg: 'white' }).out;
assert(white[10 * w + 10] > 250 && white[130 * w + 100] > 150, 'background putih / wajah terjaga');

// brush: paksa area jadi background / subjek
const edit = new Float32Array(w * h).fill(0); edit[0] = -1; edit[1] = 1;
const em = applyEdits(new Float32Array(w * h).fill(0.5), edit);
assert.equal(em[0], 0); assert.equal(em[1], 1); assert.equal(em[2], 0.5);

// Atkinson menghasilkan bit 0/1 dan kira-kira separuh hitam di abu-abu 50%
const gray = new Float32Array(64 * 64).fill(128), a = atkinson(gray, 64, 64);
const frac = a.reduce((s, v) => s + v, 0) / a.length;
assert([...a].every(v => v === 0 || v === 1) && frac > 0.3 && frac < 0.7, `atkinson ${frac}`);

// Gamma: > 1 mencerahkan, 1 = netral
const t1 = Float32Array.of(100), t2 = Float32Array.of(100); adjust(t1, 1, 1, { gamma: 1 }); adjust(t2, 1, 1, { gamma: 2 });
assert(Math.abs(t1[0] - 100) < 0.01 && t2[0] > 100);

// Estimasi density membedakan area hitam pekat
const solid = new Uint8Array(64 * 64).fill(1), sparse = new Uint8Array(64 * 64); sparse[5] = 1;
assert.equal(estimateDensity(solid, 64, 64, 8).level, 'tinggi');
assert.equal(estimateDensity(sparse, 64, 64, 8).level, 'ringan');
console.log('Semua uji cleanup lulus.');
