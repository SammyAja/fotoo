// Memuat foto, menaruhnya di area cetak, lalu menyesuaikan kecerahan/kontras/ketajaman.
const MAX_BYTES = 20 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const clamp = v => (v < 0 ? 0 : v > 255 ? 255 : v);

export function loadImage(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('Tidak ada foto yang dipilih.'));
    if (!TYPES.includes(file.type)) return reject(new Error('Format belum didukung. Pakai JPG, PNG, atau WEBP.'));
    if (file.size > MAX_BYTES) return reject(new Error('Foto lebih dari 20 MB. Perkecil dulu, lalu pilih lagi.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Foto tidak bisa dibuka. File mungkin rusak.')); };
    img.src = url;
  });
}

// Gambar foto ke kanvas seukuran area cetak (dot), rasio asli dipertahankan.
export function renderToCanvas(img, s, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  const m = Math.round((s.marginMm / 25.4) * s.dpi), aw = w - 2 * m, ah = h - 2 * m;
  // Crop (persen dari tiap sisi) dipotong dari foto asli sebelum diputar dan dimuat ke area cetak.
  const nw = img.naturalWidth, nh = img.naturalHeight;
  const cl = (s.cropL || 0) / 100, cr = (s.cropR || 0) / 100, ct = (s.cropT || 0) / 100, cb = (s.cropB || 0) / 100;
  const sx = nw * cl, sy = nh * ct, sw = Math.max(nw * 0.1, nw * (1 - cl - cr)), sh = Math.max(nh * 0.1, nh * (1 - ct - cb));
  const turned = s.rotate % 180 !== 0;
  const iw = turned ? sh : sw;
  const ih = turned ? sw : sh;
  const k = Math.min(aw / iw, ah / ih) * s.zoom;
  x.save();
  x.beginPath(); x.rect(m, m, aw, ah); x.clip();
  x.translate(w / 2 + (s.offsetX * aw) / 100, h / 2 + (s.offsetY * ah) / 100);
  x.rotate((s.rotate * Math.PI) / 180);
  x.scale(k, k);
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  x.restore();
  return c;
}

// Grayscale hanya untuk proses internal.
export function toGray(canvas) {
  const { width: w, height: h } = canvas;
  const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return g;
}

// Kurva tonal: exposure, brightness, contrast, lalu gamma (gamma > 1 = lebih terang). Bagian yang kosong dianggap netral.
export function toneFn(s, contrastBoost = 0) {
  const ex = Math.pow(2, (s.exposure || 0) / 50), b = (s.brightness || 0) * 2.55;
  const cc = Math.min(((s.contrast || 0) + contrastBoost) * 2.55, 250);
  const f = (259 * (cc + 255)) / (255 * (259 - cc)), gi = 1 / (s.gamma || 1);
  return v => { const x = clamp(f * (v * ex + b - 128) + 128); return gi === 1 ? x : 255 * Math.pow(x / 255, gi); };
}

export function adjust(g, w, h, s, contrastBoost = 0) {
  const t = toneFn(s, contrastBoost);
  for (let i = 0; i < g.length; i++) g[i] = t(g[i]);
  if (s.sharpness > 0) sharpen(g, w, h, s.sharpness / 50);
}

function sharpen(g, w, h, amount) {
  const o = Float32Array.from(g);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    let sum = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += g[(y + dy) * w + x + dx];
    const i = y * w + x;
    o[i] = clamp(g[i] + amount * (g[i] - sum / 9));
  }
  g.set(o);
}

// Saran kecerahan & kontras dari histogram foto (persentil 2% dan 98%).
export function suggest(g) {
  const hist = new Uint32Array(256); let sum = 0;
  for (const v of g) { hist[v | 0]++; sum += v; }
  const pct = p => { let a = 0; for (let i = 0; i < 256; i++) { a += hist[i]; if (a >= g.length * p) return i; } return 255; };
  const range = pct(0.98) - pct(0.02), mean = sum / g.length;
  return {
    contrast: Math.max(0, Math.min(60, Math.round((220 - range) / 2))),
    brightness: Math.max(-40, Math.min(40, Math.round(((140 - mean) / 2.55) * 0.6))),
  };
}
