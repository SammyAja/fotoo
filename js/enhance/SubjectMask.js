// Estimasi area subjek secara lokal (tanpa model neural). Heuristik: beda terhadap warna tepi foto,
// tekstur, warna kulit, dan prior posisi tengah. Hasilnya perkiraan, bukan segmentasi sempurna:
// koreksi dengan slider dan kuas di UI.

function boxMean(src, w, h, r) {
  const W = w + 1, I = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += src[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r) + 1;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r) + 1;
      out[y * w + x] = (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}
export { boxMean };

function morph(bin, w, h, r, dilate) {
  if (r <= 0) return bin;
  const m = boxMean(bin, w, h, r), out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = dilate ? (m[i] > 0.001 ? 1 : 0) : (m[i] > 0.999 ? 1 : 0);
  return out;
}

function largestComponent(bin, w, h) {
  const lab = new Int32Array(w * h), stack = new Int32Array(w * h);
  let best = 0, bestSize = 0, id = 0;
  for (let s = 0; s < bin.length; s++) {
    if (!bin[s] || lab[s]) continue;
    id++; let sp = 0, size = 0; stack[sp++] = s; lab[s] = id;
    while (sp) {
      const i = stack[--sp]; size++;
      const x = i % w, y = (i / w) | 0;
      if (x > 0 && bin[i - 1] && !lab[i - 1]) { lab[i - 1] = id; stack[sp++] = i - 1; }
      if (x < w - 1 && bin[i + 1] && !lab[i + 1]) { lab[i + 1] = id; stack[sp++] = i + 1; }
      if (y > 0 && bin[i - w] && !lab[i - w]) { lab[i - w] = id; stack[sp++] = i - w; }
      if (y < h - 1 && bin[i + w] && !lab[i + w]) { lab[i + w] = id; stack[sp++] = i + w; }
    }
    if (size > bestSize) { bestSize = size; best = id; }
  }
  const out = new Uint8Array(w * h);
  if (best) for (let i = 0; i < out.length; i++) out[i] = lab[i] === best ? 1 : 0;
  return out;
}

function fillHoles(bin, w, h) {
  const reach = new Uint8Array(w * h), stack = new Int32Array(w * h);
  let sp = 0;
  const push = i => { if (!bin[i] && !reach[i]) { reach[i] = 1; stack[sp++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (sp) {
    const i = stack[--sp], x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = reach[i] ? 0 : 1;
  return out;
}

// g: grayscale Float32 (0-255); rgba: ImageData.data (opsional, untuk deteksi warna kulit); sens 0-100.
export function estimateSubject(g, w, h, rgba, sens = 50) {
  const n = w * h, gs = boxMean(g, w, h, 2);
  const bt = Math.max(2, Math.round(h * 0.08)), bs = Math.max(2, Math.round(w * 0.06));
  let s = 0, s2 = 0, c = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (y < bt || ((x < bs || x >= w - bs) && y < h * 0.6)) { const v = g[y * w + x]; s += v; s2 += v * v; c++; }
  }
  const mu = s / c, sd = Math.max(8, Math.sqrt(Math.max(0, s2 / c - mu * mu)));

  const g2 = new Float32Array(n);
  for (let i = 0; i < n; i++) g2[i] = g[i] * g[i];
  const m1 = boxMean(g, w, h, 3), m2 = boxMean(g2, w, h, 3), tex = new Float32Array(n);
  for (let i = 0; i < n; i++) tex[i] = Math.sqrt(Math.max(0, m2[i] - m1[i] * m1[i]));
  let tb = 0, tc = 0;
  for (let y = 0; y < bt; y++) for (let x = 0; x < w; x++) { tb += tex[y * w + x]; tc++; }
  tb /= tc || 1;

  let skin = null;
  if (rgba) {
    const sk = new Float32Array(n);
    for (let i = 0, k = 0; i < n; i++, k += 4) {
      const r = rgba[k], gg = rgba[k + 1], b = rgba[k + 2];
      const cb = 128 - 0.168736 * r - 0.331264 * gg + 0.5 * b, cr = 128 + 0.5 * r - 0.418688 * gg - 0.081312 * b;
      sk[i] = cb > 77 && cb < 127 && cr > 133 && cr < 173 ? 1 : 0;
    }
    skin = boxMean(sk, w, h, 4);
  }

  const wd = 0.5, wt = 0.1, ws = skin ? 0.2 : 0, wc = 0.2, wsum = wd + wt + ws + wc;
  const score = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const d = Math.min(Math.abs(gs[i] - mu) / sd / 3, 1);
    const t = Math.min(Math.max(0, tex[i] - tb) / 20, 1);
    const cx = (x - w / 2) / (0.4 * w), cy = (y - h / 2) / (0.45 * h);
    score[i] = (wd * d + wt * t + ws * (skin ? skin[i] : 0) + wc * Math.exp(-(cx * cx + cy * cy) / 2)) / wsum;
  }
  const sm = boxMean(score, w, h, 3), thr = 0.5 - ((sens - 50) / 100) * 0.3;
  let bin = new Uint8Array(n);
  for (let i = 0; i < n; i++) bin[i] = sm[i] > thr ? 1 : 0;
  bin = morph(morph(bin, w, h, 2, false), w, h, 2, true);
  bin = morph(morph(bin, w, h, 4, true), w, h, 4, false);
  return fillHoles(largestComponent(bin, w, h), w, h);
}

// Perluas/persempit, lalu haluskan tepi supaya tidak ada garis potong tajam.
export function finalizeMask(bin, w, h, { grow = 0, feather = 6 } = {}) {
  const b = grow > 0 ? morph(bin, w, h, grow, true) : grow < 0 ? morph(bin, w, h, -grow, false) : bin;
  let m = Float32Array.from(b);
  if (feather > 0) m = boxMean(boxMean(m, w, h, feather), w, h, feather);
  return m;
}

// edit: -1 = paksa background, +1 = paksa subjek (hasil kuas), 0 = ikut deteksi otomatis.
export function applyEdits(m, edit) {
  if (!edit) return m;
  const out = new Float32Array(m.length);
  for (let i = 0; i < m.length; i++) { const e = edit[i]; out[i] = e > 0 ? m[i] + (1 - m[i]) * e : e < 0 ? m[i] * (1 + e) : m[i]; }
  return out;
}

// Mask dari model AI (alpha lembut, termasuk rambut): perluas/persempit tanpa merusak tepi lembut.
export function growAlpha(alpha, w, h, grow) {
  if (!grow) return alpha;
  const bin = new Uint8Array(alpha.length);
  for (let i = 0; i < bin.length; i++) bin[i] = alpha[i] > 0.5 ? 1 : 0;
  const f = boxMean(Float32Array.from(morph(bin, w, h, Math.abs(grow), grow > 0)), w, h, 3), out = new Float32Array(alpha.length);
  for (let i = 0; i < out.length; i++) out[i] = grow > 0 ? Math.max(alpha[i], f[i]) : Math.min(alpha[i], f[i]);
  return out;
}
